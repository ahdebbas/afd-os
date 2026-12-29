import test from 'node:test'
import assert from 'node:assert/strict'
import { FITNESS } from './data.js'
import { exerciseId, exercisePR, lastRecordedWeight, loggedExercises, storedWeight, withWeight, workingWeight, workoutPRs, workoutSnapshot } from './workoutHistory.js'
import { BEIRUT_PROGRAM, LEGACY_BEIRUT_PROGRAM, LEGACY_QATAR_PROGRAM } from './workoutPrograms.js'

test('identity merges spelling aliases and renamed lifts but never different equipment or ambiguous legacy alternatives', () => {
  assert.equal(exerciseId('Barbell Back Squat'), exerciseId('Barbell Squat'))
  assert.equal(exerciseId('Dumbbell Incline Press'), exerciseId('Incline Dumbbell Press'))
  assert.equal(exerciseId(' Cable   Rear Delt Fly '), exerciseId('Rear Delt Cable Fly'))
  assert.equal(exerciseId('Romanian Deadlift (dumbbell)'), exerciseId('Romanian Deadlift'))
  assert.notEqual(exerciseId('Hip Thrust Machine'), exerciseId('Barbell Hip Thrust'))
  assert.notEqual(exerciseId('Flat Barbell / Smith Bench Press'), exerciseId('Barbell Bench Press'))
  assert.notEqual(exerciseId('Reverse Pec Deck'), exerciseId('Rear Delt Cable Fly'))
  assert.notEqual(exerciseId('Machine Shoulder Press'), exerciseId('Smith Machine Shoulder Press'))
})

test('last weights and PRs require a gym when history mixes locations', () => {
  const sessions = [
    { date: '2026-10-05', programId: 'beirut', weights: { 'Cable Rear Delt Fly': 17.5 } },
    { date: '2026-10-02', weights: { 'Rear Delt Cable Fly': 20 } },
  ]
  const before = JSON.stringify(sessions)
  assert.deepEqual(lastRecordedWeight(sessions, 'Rear Delt Cable Fly', undefined, 'beirut'), { date: '2026-10-05', weight: 17.5 })
  assert.deepEqual(lastRecordedWeight(sessions, 'Cable Rear Delt Fly', '2026-10-05', 'beirut'), null)
  assert.equal(exercisePR(sessions, 'Rear Delt Cable Fly', 'beirut'), 17.5)
  assert.equal(lastRecordedWeight(sessions, 'Rear Delt Cable Fly'), null)
  assert.deepEqual(workoutPRs(sessions), [])
  assert.deepEqual(workoutPRs(sessions, {}, 'beirut'), [['Cable Rear Delt Fly', 17.5]])
  assert.equal(JSON.stringify(sessions), before)
})

test('invalid weights are ignored and unlogged exercises have no invented date', () => {
  assert.equal(lastRecordedWeight([{ date: '2026-10-01', weights: { 'Lat Pulldown': 'bad' } }], 'Lat Pulldown'), null)
  assert.equal(lastRecordedWeight([], 'Lat Pulldown'), null)
})

test('logging keeps one weight and snapshots exercise swaps without requiring per-set inputs', () => {
  const exercises = BEIRUT_PROGRAM[2].exercises.map((exercise, index) => index === 0 ? { ...exercise, name: 'Incline Dumbbell Press' } : exercise)
  const snapshot = workoutSnapshot(exercises, name => name === 'Incline Dumbbell Press' ? 25 : null)
  assert.deepEqual(snapshot.weights, { 'Incline Dumbbell Press': 25 })
  assert.equal(snapshot.exerciseLogs, undefined)
  assert.equal(snapshot.exercises[0].name, 'Incline Dumbbell Press')
  assert.notEqual(snapshot.exercises[0], exercises[0])
  assert.deepEqual(loggedExercises(snapshot, BEIRUT_PROGRAM, LEGACY_BEIRUT_PROGRAM, 2), exercises)
  assert.equal(BEIRUT_PROGRAM[2].exercises[0].name, 'Incline Chest Press Machine')
})

test('legacy logged Beirut dates retain their original prescription after template update', () => {
  const session = { date: '2026-01-02', programId: 'beirut', idx: 1, weights: { 'Barbell Hip Thrust': 100 } }
  assert.equal(loggedExercises(session, BEIRUT_PROGRAM, LEGACY_BEIRUT_PROGRAM, 1), LEGACY_BEIRUT_PROGRAM[1].exercises)
  assert.equal(loggedExercises(null, BEIRUT_PROGRAM, LEGACY_BEIRUT_PROGRAM, 1), BEIRUT_PROGRAM[1].exercises)
  assert.equal(session.weights['Barbell Hip Thrust'], 100)
})

test('recorded weights follow renamed lifts into the 4-day program without inventing new ones', () => {
  const weights = {
    'Barbell Squat': 120, 'Hip Thrust': 110, 'Hip Thrust Machine': 100, 'Barbell Hip Thrust': 150,
    'Smith Machine Incline Press': 60, 'Chest Press Machine': 50, 'Pec Deck / Cable Fly (high-to-low)': 40,
    'Triceps Pushdown (rope)': 30, 'Leg Press (feet high/wide)': 180, 'Leg Curl Machine': 45, 'Calf Raise Machine': 80,
    'Romanian Deadlift (dumbbell)': 32.5, 'Romanian Deadlift': 90, 'Lat Pulldown': 70, 'Cable Lateral Raise': 12.5,
    'Hip Abduction Machine': 70, 'Smith Machine Shoulder Press': 40, 'Rear Delt Cable Fly': 15,
  }
  const sessions = [{ date: '2026-12-10', idx: 3, name: 'Quads & Glutes', weights: { 'Hip Thrust Machine': 95, 'Leg Curl Machine': 42.5 } }]
  const resolve = (name, live = weights) => workingWeight({ session: null, weights: live, sessions, name, date: '2026-12-15', legacyProgram: LEGACY_QATAR_PROGRAM })
  const names = FITNESS.program.flatMap(day => day.exercises.map(exercise => exercise.name))

  assert.deepEqual(Object.fromEntries(names.map(name => [name, resolve(name)])), {
    'Incline Smith Machine Press': 60, 'Pec Deck': 40, 'Chest-Supported Row': null, 'Cable Lateral Raise': 12.5,
    'Cable Triceps Pushdown': 30, 'Cable Biceps Curl': null, 'Weighted Cable Crunch': null,
    'Barbell Squat': 120, 'Leg Press': 180, 'Hip Thrust': 100, 'Seated Hamstring Curl': 45,
    'Hip Abduction Machine': 70, 'Standing Calf Raise': 80,
    'Incline Dumbbell Press': null, 'Lat Pulldown': 70, 'Machine Chest Press': 50, 'Seated Cable Row': null,
    'Machine Shoulder Press': null, 'Reverse Pec Deck': null, 'Reverse Crunch': null,
    'Romanian Deadlift': 32.5, 'Low-to-High Cable Fly': null, 'Preacher Biceps Curl': null,
    'Overhead Cable Triceps Extension': null, 'Weighted Ab Crunch Machine': null,
  })
  assert.equal(resolve('Hip Thrust', {}), 95)
  assert.equal(resolve('Seated Hamstring Curl', {}), 42.5)
  assert.equal(lastRecordedWeight(sessions, 'Hip Thrust').date, '2026-12-10')
  assert.equal(exercisePR(sessions, 'Hip Thrust'), 95)
})

test('live weights prefer the previous template spelling, ignore invalid values and fall back to the heaviest', () => {
  const stale = { 'Hip Thrust': 110, 'Hip Thrust Machine': 100 }
  assert.equal(storedWeight(stale, 'Hip Thrust', ['Hip Thrust Machine']), 100)
  assert.equal(storedWeight(stale, 'Hip Thrust'), 110)
  assert.equal(storedWeight({ 'Hip Thrust Machine': 'bad', 'Hip Thrust': 0 }, 'Hip Thrust'), null)
  assert.equal(storedWeight(undefined, 'Hip Thrust'), null)
})

test('setting or clearing a working weight replaces every spelling without touching other equipment', () => {
  const weights = { 'Hip Thrust Machine': 100, 'Hip Thrust': 110, 'Barbell Hip Thrust': 150 }
  const before = JSON.stringify(weights)
  assert.deepEqual(withWeight(weights, 'Hip Thrust', 105), { 'Hip Thrust': 105, 'Barbell Hip Thrust': 150 })
  assert.deepEqual(withWeight(weights, 'Hip Thrust', null), { 'Barbell Hip Thrust': 150 })
  assert.equal(JSON.stringify(weights), before)
})

test('legacy Qatar days logged without a snapshot keep their original exercises and weights', () => {
  const session = { date: '2026-08-01', idx: 1, name: 'Glutes & Hams', weights: { 'Hip Thrust Machine': 100 } }
  assert.equal(loggedExercises(session, FITNESS.program, LEGACY_QATAR_PROGRAM, 1), LEGACY_QATAR_PROGRAM[1].exercises)
  assert.equal(loggedExercises(null, FITNESS.program, LEGACY_QATAR_PROGRAM, 1), FITNESS.program[1].exercises)
  assert.equal(workingWeight({ session, weights: {}, sessions: [session], name: 'Hip Thrust Machine', date: session.date }), 100)
})
