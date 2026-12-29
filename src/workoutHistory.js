import { withSubstitution } from './workoutRotation.js'

const ALIASES = [
  ['Barbell Back Squat', 'Barbell Squat'],
  ['Incline Dumbbell Press', 'Dumbbell Incline Press', 'Incline DB Press'],
  ['Leg Extension', 'Leg Extension Machine'],
  ['Machine Shoulder Press', 'Shoulder Press Machine'],
  ['Cable Rear Delt Fly', 'Rear Delt Cable Fly'],
  ['Hammer Curl', 'Hammer Curl (dumbbell)'],
  ['Bulgarian Split Squat', 'Bulgarian Split Squat (dumbbell)'],
  // Renames from the previous Qatar split; recorded weights follow the lift.
  ['Incline Smith Machine Press', 'Smith Machine Incline Press'],
  ['Machine Chest Press', 'Chest Press Machine'],
  ['Hip Thrust', 'Hip Thrust Machine'],
  ['Cable Triceps Pushdown', 'Triceps Pushdown (rope)'],
  ['Leg Press', 'Leg Press (feet high/wide)'],
  ['Seated Hamstring Curl', 'Seated Leg Curl', 'Leg Curl Machine'],
  ['Standing Calf Raise', 'Calf Raise Machine'],
  ['Pec Deck', 'Pec Deck / Cable Fly (high-to-low)'],
  ['Romanian Deadlift', 'Romanian Deadlift (dumbbell)'],
]

const normalize = name => name.trim().replace(/\s+/g, ' ').toLowerCase()
const aliases = new Map(ALIASES.flatMap(group => group.map(name => [normalize(name), group[0]])))
export const exerciseId = name => normalize(aliases.get(normalize(name)) ?? name)
export const exerciseName = name => aliases.get(normalize(name)) ?? name.trim()

const positiveWeight = weight => Number.isFinite(Number(weight)) && Number(weight) > 0

// A caller may pass an already scoped collection. Mixed history needs a gym.
function scopedHistory(sessions, gym) {
  if (gym) return sessions.filter(s => s.programId === gym)
  return sessions.every(s => s.programId === sessions[0].programId) ? sessions : []
}

export function lastRecordedWeight(sessions, name, beforeDate = '9999-12-31', gym) {
  const id = exerciseId(name)
  const ordered = scopedHistory(sessions, gym).filter(session => session.date < beforeDate).sort((a, b) => b.date.localeCompare(a.date))
  for (const session of ordered) {
    const entry = Object.entries(session.weights || {}).find(([key, weight]) =>
      exerciseId(key) === id && positiveWeight(weight))
    if (entry) return { date: session.date, weight: Number(entry[1]) }
  }
  return null
}

// Working weight saved under any spelling of the lift. Spellings from the previous template
// (`preferred`) win over defaults stored under another name; otherwise the heaviest is used.
export function storedWeight(weights = {}, name, preferred = []) {
  const id = exerciseId(name)
  const matches = Object.entries(weights).filter(([key, weight]) => exerciseId(key) === id && positiveWeight(weight))
  const pool = matches.filter(([key]) => preferred.includes(key))
  const candidates = pool.length ? pool : matches
  return candidates.length ? Math.max(...candidates.map(([, weight]) => Number(weight))) : null
}

// Sets or clears the working weight for a lift, replacing every spelling so a cleared value cannot resurface.
export function withWeight(weights = {}, name, weight) {
  const id = exerciseId(name)
  const next = Object.fromEntries(Object.entries(weights).filter(([key]) => exerciseId(key) !== id))
  if (weight != null) next[name] = weight
  return next
}

// A logged day's own weight, else the live working weight, else the last recorded one.
export function workingWeight({ session, weights, sessions, name, date, legacyProgram = [], programId }) {
  const preferred = legacyProgram.flatMap(day => day.exercises.map(exercise => exercise.name))
  if (session) return session.weights?.[name] ?? null
  return storedWeight(weights, name, preferred) ?? lastRecordedWeight(sessions, name, date, programId)?.weight ?? null
}

export function workoutPRs(sessions, weights = {}, gym) {
  const best = new Map()
  const consider = (name, weight) => {
    const id = exerciseId(name)
    if (Number.isFinite(Number(weight)) && Number(weight) > (best.get(id)?.[1] ?? 0)) best.set(id, [exerciseName(name), Number(weight)])
  }
  Object.entries(weights).forEach(([name, weight]) => consider(name, weight))
  scopedHistory(sessions, gym).forEach(session => Object.entries(session.weights || {}).forEach(([name, weight]) => consider(name, weight)))
  return [...best.values()].sort((a, b) => b[1] - a[1])
}

export const exercisePR = (sessions, name, gym) =>
  workoutPRs(sessions, {}, gym).find(([key]) => exerciseId(key) === exerciseId(name))?.[1] ?? 0

export function loggedExercises(session, program, legacyProgram, day) {
  if (session && !session.exercises && program[day]?.rotationDay != null) {
    return Object.keys(session.weights ?? {}).map(name => ({name}))
  }
  return session?.exercises ?? (session && !session.templateVersion ? legacyProgram[day]?.exercises : null) ?? program[day].exercises
}

export function exercisesForWorkout({ date, programId, day, program, legacyProgram, session, swaps }) {
  const exercises = loggedExercises(session, program, legacyProgram, day)
  const suffix = program[day].rotationDay == null ? '' : program[day].templateVersion === 5 ? ':v5' : ':v4'
  const substitutions = swaps[`${date}:${programId}:${day}${suffix}`]
  if (!session && substitutions && suffix) return exercises.map((exercise, index) =>
    substitutions[index] ? withSubstitution(exercise, substitutions[index]) : exercise)
  return session || !substitutions ? exercises : exercises.map((exercise, index) => ({
    ...exercise, name: substitutions[index] ?? exercise.name,
  }))
}

export const workoutProgressKey = (date, name) => `${date}:${name}`
export const checkedExercises = (progress, key) => Array.isArray(progress[key]) ? progress[key] : []

export function workoutSnapshot(exercises, effectiveWeight) {
  const weights = {}
  exercises.forEach(exercise => {
    const weight = effectiveWeight(exercise.name)
    if (weight != null) weights[exercise.name] = weight
  })
  return { exercises: exercises.map(exercise => ({ ...exercise })), weights, templateVersion: 2 }
}
