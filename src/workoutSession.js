import { knownGym, actualId, nonOverheadLifts } from './workoutRotation.js'
import { isDateKey } from './dates.js'

// New sessions keep an immutable prescription alongside explicit working sets.
// No set, timestamp or station is reconstructed from an old template or load.
const normalized = value => String(value ?? '').trim().replace(/\s+/g, ' ').toLowerCase()
export const decimal = value => {
  const text = String(value ?? '').replace(',', '.').trim()
  return /^(?:\d+(?:\.\d*)?|\.\d+)$/.test(text) ? Number(text) : NaN
}
export const formatClock = seconds => {
  const total = Math.max(0, Math.floor(seconds))
  const pad = n => String(n).padStart(2, '0')
  return [total >= 3600 && Math.floor(total / 3600), pad(Math.floor(total / 60) % 60), pad(total % 60)].filter(x => x !== false).join(':')
}

export function prescription(exercise) {
  const match = String(exercise.sets).match(/^\s*(\d+)\s*[x×]\s*(\d+)\s*(?:[–-]\s*(\d+))?\s*$/i)
  if (!match) return null
  const count = Number(match[1]), min = Number(match[2]), top = Number(match[3] ?? match[2])
  if (!count || count > 30 || !min || min > top || top > 500) return null
  return { count, min, max: top, rest: Number.isInteger(exercise.rest) && exercise.rest >= 0 ? exercise.rest : 90 }
}

const muscles = [
  ['Back', /pulldown|pull[- ]?ups?|row\b/i],
  ['Shoulders', /shoulder|lateral raise|rear[- ]delt|reverse fly|reverse pec|front raise/i],
  ['Chest', /chest press|incline.*press|bench press|pec deck|cable fly/i],
  ['Arms', /biceps|triceps|hammer curl|cable (curl|pushdown)/i],
  ['Core', /crunch|plank/i],
  ['Legs', /leg|hip thrust|hip abduction|abductor|kickback|squat|calf|deadlift|hamstring|pull-through/i],
]
export const groupFor = name => muscles.find(([, pattern]) => pattern.test(name))?.[0] ?? 'Other'
export const defaultConvention = name => /pull[- ]?ups?|reverse crunch|side-lying leg raise|quadruped kickback/i.test(name) ? 'Bodyweight' : /dumbbell/i.test(name) ? 'Per hand' : 'Total'
export const setupKey = (gym, item) => JSON.stringify([gym, actualId(item), item.station, item.convention].map(normalized))
export const comparable = item => Boolean((item.exerciseId || normalized(item.station)) && item.convention)

export function validSet(set) {
  return !!(set?.id && set.exercise && set.completedAt && Number.isFinite(set.kg) && set.kg <= 2000 &&
    (set.kg > 0 || (set.kg === 0 && set.convention === 'Bodyweight')) &&
    Number.isInteger(set.reps) && set.reps > 0 && set.reps <= 500)
}
export function confirmedSets(session) {
  const seen = new Set()
  if (!Array.isArray(session?.sets)) return []
  return session.sets.filter(set => {
    if (!validSet(set) || set.warmup || set.type === 'warmup' || seen.has(set.id)) return false
    seen.add(set.id)
    return true
  })
}

export function workingSets(sessions) {
  const seen = new Set()
  return sessions.flatMap(session => confirmedSets(session).filter(set => {
    const key = JSON.stringify([session.id ?? session.date, set.id])
    if (seen.has(key)) return false
    seen.add(key)
    return true
  }))
}
export const forMove = (session, exercise) => confirmedSets(session).filter(set => actualId(set) === actualId(exercise))
export const validDraft = draft => Boolean(draft?.id && draft.name && isDateKey(draft.date) &&
  knownGym(draft.programId) && Number.isFinite(draft.startedAt) &&
  draft.input && typeof draft.input === 'object' && !Array.isArray(draft.input) &&
  ['kg','reps'].every(key=>draft.input[key]==null || ['number','string'].includes(typeof draft.input[key])) &&
  Number.isInteger(draft.cursor) && Array.isArray(draft.exercises) && draft.exercises[draft.cursor] &&
  draft.exercises.every(e => e?.name && prescription(e)) && Array.isArray(draft.sets) && draft.sets.every(validSet))

export function matchingHistory(sessions, gym, exercise, { allRanges = false } = {}) {
  if (!knownGym(gym) || !comparable(exercise)) return []
  const key = setupKey(gym, exercise)
  const target = prescription(exercise)
  return sessions.filter(session => session.programId === gym).map(session => ({
    ...session, sets: confirmedSets(session).filter(item => comparable(item) && setupKey(gym, item) === key && (allRanges || !exercise.slotId || !target ||
      item.range === target.min+'-'+target.max || (!item.range && session.exercises?.some(e=>{
        const old = prescription(e)
        return actualId(e)===actualId(item) && old?.min===target.min && old.max===target.max
      })))),
  })).filter(session => session.sets.length).sort((a, b) => b.date.localeCompare(a.date) || b.endedAt - a.endedAt)
}

export const bestSet = sets => sets.reduce((best, set) =>
  !best || set.kg > best.kg || (set.kg === best.kg && set.reps > best.reps) ? set : best, null)

export function progressEvidence(history, plan) {
  const target = prescription(plan)
  const last = history[0]?.sets ?? []
  const ready = !!target && last.length === target.count && last.every(s => (plan.slotId ? s.rir == null || s.rir >= (history[0].week===1?2:1) : s.formConfirmed) && s.reps >= target.max && s.kg === last[0].kg)
  const sequence = session => JSON.stringify(session.sets.map(set => [set.kg, set.reps]))
  const repeated = history.length >= 3 && history.slice(1, 3).every(day => sequence(day) === sequence(history[0]))
  return { ready, optional:last.some(s=>s.rir==null), repeated, best: bestSet(history.flatMap(h => h.sets)) }
}

export function volume(sessions) {
  const groups = new Map()
  for (const set of workingSets(sessions)) {
    const key = set.group || groupFor(set.exercise)
    groups.set(key, (groups.get(key) || 0) + 1)
  }
  return [...groups].sort((a, b) => b[1] - a[1])
}

export function allowedExercise(exercise, preferences = {}) {
  if (exercise.unavailable) return false
  if (preferences.excluded?.includes(exercise.name)) return false
  if (!preferences.noOverhead) return true
  if (exercise.cue && exercise.name !== 'Lat Pulldown') return true
  if (exercise.exerciseId && nonOverheadLifts.has(exercise.name)) return true
  // Restriction on: only allow classified movements with known non-overhead paths.
  return /^(barbell (back )?squat|barbell bench press|leg (press|extension)|seated (leg|hamstring) curl|machine chest press|chest press machine|seated cable row|romanian deadlift|barbell hip thrust|hip thrust|reverse crunch|standing calf raise|hammer curl|cable biceps curl|dumbbell biceps curl|cable triceps pushdown|incline dumbbell press|pec deck|cable lateral raise|reverse pec deck)$/i.test(exercise.name)
}

export function createDraft({ programId, idx, date, plan, preferences = {}, now = Date.now(), today = date }) {
  const exercises = plan.exercises.map(e => ({
    ...e, station: e.station ?? '', convention: e.convention ?? defaultConvention(e.name),
    stepKnown:e.increment != null, increment: e.increment ?? 2.5, group: e.group || groupFor(e.name),
  }))
  if (!exercises.length || exercises.some(e => !prescription(e))) return null
  return {
    templateVersion:plan.templateVersion, templateId:plan.templateId, week:plan.week, extras:[],
    id: crypto.randomUUID(), programId, idx, name: plan.name, date, exercises, rotationDay:plan.rotationDay,
    startedAt: now, backdated: date < today, autoRest: date === today && preferences.autoRest !== false,
    cursor: 0, sets: [], restUntil: null, input: {}, editing: null,
  }
}

export function selectExercise(draft, cursor) {
  if (cursor === draft.cursor || !draft.exercises[cursor]) return draft
  const pending = { ...draft.pending }
  pending[draft.cursor] = { input: draft.input, editing: draft.editing }
  const saved = pending[cursor]
  delete pending[cursor]
  return { ...draft, cursor, previousCursor: draft.cursor, pending, input: saved?.input ?? {}, editing: saved?.editing ?? null }
}

// Pair by position in this draft's stable queue. Never change the program order.
export function supersetPartner(draft) {
  const pair = draft.superset
  if (!Array.isArray(pair) || pair.length !== 2 || !pair.includes(draft.cursor)) return -1
  const other = pair.find(i => i !== draft.cursor)
  return Number.isInteger(other) && draft.exercises[other] ? other : -1
}

export function pairExercises(draft, partner) {
  if (partner == null) return { ...draft, superset:null, roundStartedBy:null }
  const pair = [draft.cursor, partner]
  if (!Number.isInteger(partner) || partner === draft.cursor || pair.some(i => {
    const move = draft.exercises[i]
    return !move || forMove(draft, move).length >= prescription(move).count
  })) return draft
  return { ...draft, superset:pair, roundStartedBy:null }
}

export function quickExercise(draft) {
  const { cursor, exercises, previousCursor } = draft
  const available = i => Number.isInteger(i) && i !== cursor && exercises[i] &&
    forMove(draft, exercises[i]).length < prescription(exercises[i]).count
  const partner = supersetPartner(draft)
  if (available(partner)) return partner
  if (available(previousCursor)) return previousCursor
  for (let offset = 1; offset < exercises.length; offset++) {
    const i = (cursor + offset) % exercises.length
    if (available(i)) return i
  }
  return -1
}

export function logSet(draft, { kg, reps, now = Date.now(), formConfirmed = false }) {
  const exercise = draft.exercises[draft.cursor]
  const existing = draft.sets.find(set => set.id === draft.editing)
  const target = prescription(exercise)
  const { rir, type = 'working' } = draft.input
  if (rir != null && rir !== '' && (!Number.isInteger(decimal(rir)) || decimal(rir)>10)) return null
  const item = {
    type, rir:rir == null || rir === '' ? null : decimal(rir), slotId:exercise.slotId ?? null,
    primary:exercise.primary ?? null, secondary:exercise.secondary ?? null, familyId:exercise.familyId ?? null,
    range:target && target.min+'-'+target.max,
    id: existing?.id ?? crypto.randomUUID(), exercise: exercise.name, exerciseId:actualId(exercise),
    kg: decimal(kg), reps: decimal(reps), station: exercise.station, convention: exercise.convention,
    group: exercise.group, formConfirmed, completedAt: existing?.completedAt ?? now,
  }
  if (!validSet(item) || !target || (existing && actualId(existing) !== actualId(exercise))) return null
  if (!existing && ['warmup','drop'].includes(type)) return { ...draft, input:{}, extras:[...(draft.extras ?? []),item] }
  if (existing) return { ...draft, editing: null, input: {}, sets: draft.sets.map(set => set.id === item.id ? item : set) }
  const sets = [...draft.sets, item]
  const remaining = e => sets.filter(set => actualId(set) === actualId(e)).length < prescription(e).count
  if (sets.filter(set => actualId(set) === actualId(exercise)).length > target.count) return null
  const partner = supersetPartner(draft)
  const paired = partner >= 0 && remaining(draft.exercises[partner])
  // The two lifts may have different set counts before they're paired.
  const startRound = paired && draft.roundStartedBy !== partner
  const cursor = paired ? partner : remaining(exercise) ? draft.cursor : draft.exercises.findIndex(remaining)
  const logged = {
    ...draft, sets, input: {}, editing: null,
    restUntil: !startRound && cursor >= 0 && draft.autoRest && target.rest > 0 ? now + target.rest * 1000 : null,
  }
  if (partner >= 0) {
    if (!paired || !remaining(exercise)) logged.superset = null
    logged.roundStartedBy = startRound && logged.superset ? draft.cursor : null
  }
  return selectExercise(logged, cursor)
}

export function sessionSnapshot(draft, now = Date.now()) {
  if (!validDraft(draft) || !draft.sets.length) return null
  const { id, programId, idx, date, name, exercises, sets, startedAt, backdated } = draft
  const weights = Object.fromEntries(exercises.map(e => [e.name, bestSet(forMove(draft, e))?.kg]).filter(([, kg]) => kg > 0))
  return {
    id, date, programId, idx, name, exercises:exercises.map(e=>e.photo ? {...e,photo:null} : e), sets, weights, rotationDay:draft.rotationDay, templateVersion: draft.templateVersion ?? 3, templateId:draft.templateId, week:draft.week, extras:draft.extras ?? [],
    startedAt, endedAt: now, backdated, duration: backdated ? null : Math.max(0, Math.round((now - startedAt) / 1000)),
  }
}

// Queue order is stable. The active lift remains even if it exceeds the budget.
export function previewTime(draft, minutes, now = Date.now()) {
  let seconds = Math.max(0, Math.ceil(((draft.restUntil || 0) - now) / 1000))
  const ordered = [draft.exercises[draft.cursor], ...draft.exercises.filter((_, i) => i !== draft.cursor)]
  const queue = []
  let fits = true
  for (const e of ordered) {
    const { count, rest } = prescription(e)
    const remaining = count - forMove(draft, e).length
    if (remaining <= 0) continue
    const estimate = remaining * 40 + (remaining - 1) * rest + (queue.at(-1)?.rest ?? 0)
    fits = fits && (!queue.length || seconds + estimate <= minutes * 60)
    if (fits) seconds += estimate
    queue.push({ name: e.name, estimate, rest, fits })
  }
  return { seconds, queue }
}

export const scanMetrics = [['smm','Muscle'],['fatMass','Fat mass'],['fatPct','Body fat'],['weight','Weight']]
export function scanValue(scan, key) {
  const n = decimal(scan?.[key])
  if (!Number.isFinite(n) || n <= 0 || (key === 'fatPct' && n >= 100)) return null
  if (['smm','fatMass'].includes(key) && n > decimal(scan.weight)) return null
  return n
}
export function scanDelta(from, to, key) {
  const a = scanValue(from, key), b = scanValue(to, key)
  return a == null || b == null ? null : Math.round((b - a) * 100) / 100
}

export function personalRecords(session, sessions) {
  const earlier = sessions.filter(s => s.date < session.date)
  return (session.exercises ?? []).flatMap(move => {
    const current = bestSet(matchingHistory([session],session.programId,move)[0]?.sets ?? [])
    if (!current) return []
    const previous = bestSet(matchingHistory(earlier,session.programId,move).flatMap(s => s.sets))
    if (!previous || bestSet([previous,current]) === previous) return []
    return [{move, current, previous}]
  })
}

export function previousSetLabel(sets) {
  const groups = []
  for (const {kg,reps,convention} of sets) {
    const load = kg === 0 && convention === 'Bodyweight' ? 'Bodyweight' : kg+' kg'
    if (groups.at(-1)?.load !== load) groups.push({load,reps:[]})
    groups.at(-1).reps.push(reps)
  }
  return groups.map(group => group.load+' × '+group.reps.join(', ')).join(' · ')
}
