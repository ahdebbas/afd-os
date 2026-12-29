import test from 'node:test'
import assert from 'node:assert/strict'
import { rotationProgram, nextRotationDay, withSubstitution, gymLabel, canConfirmMachine } from './workoutRotation.js'
import { createDraft, logSet, sessionSnapshot, selectExercise, validDraft, matchingHistory, bestSet, volume, workingSets } from './workoutSession.js'
import { nextProgramWorkoutIdx } from './workoutPrograms.js'
import { validDataset } from './backup.js'
import { mergeRecords } from './cloudRecords.js'
import { clearCloudSyncSink, CLOUD_STATE_KEYS, persistRecord, reconcileRemote, isCloudStateDirty, resetSaveState } from './cloudSync.js'

const doha = rotationProgram('current')
const beirut = rotationProgram('beirut')
const draftFor = (programId, idx, date = '2026-12-17') =>
  createDraft({ programId, idx, date, plan:rotationProgram(programId)[idx] })
const record = (draft, kg = 20) => logSet(draft, {kg, reps:8, now:123456})

test('the two equipment lists cover the same four days and prescriptions', () => {
  const targets = [
    '4×6–8 3×8–10 3×8–12 3×8–10 3×12–15 3×10–12 3×10–12',
    '4×6–8 3×8–10 3×10–12 3×10–12 3×12–15 3×12–15',
    '4×6–8 3×8–10 3×8–10 3×8–12 3×12–15 3×10–12 3×10–12 3×12–15',
    '3×10–12 3×8–10 2×12–15 3×8–10 3×8–10 3×12–15 3×12–15',
  ]
  for (const program of [doha,beirut]) {
    assert.deepEqual(program.map(d => d.name), ['Upper A','Lower','Upper B','Full Body'])
    assert.deepEqual(program.map(d => d.exercises.map(e => e.sets).join(' ')),targets)
    for (const day of program) {
      assert.equal(new Set(day.exercises.map(e=>e.exerciseId)).size,day.exercises.length)
    }
  }
  assert.deepEqual(doha.map(day=>day.exercises.map(e=>e.exerciseId).join(' ')),[
    'smith-flat-bench-press incline-dumbbell-press seated-cable-row seated-dumbbell-shoulder-press dumbbell-lateral-raise cable-pushdown cable-curl',
    'smith-squat smith-hip-thrust dumbbell-split-squat seated-leg-curl standing-cable-hip-abduction standing-dumbbell-calf-raise',
    'smith-incline-press lat-pulldown machine-chest-press seated-cable-row cable-rear-delt-fly overhead-cable-triceps-extension cable-curl cable-crunch',
    'smith-hip-thrust dumbbell-romanian-deadlift cable-kickback machine-chest-press lat-pulldown dumbbell-lateral-raise cable-crunch',
  ])
  assert.deepEqual(beirut.map(day=>day.exercises.map(e=>e.exerciseId).join(' ')),[
    'plate-loaded-chest-press incline-dumbbell-press seated-cable-row seated-dumbbell-shoulder-press cable-lateral-raise cable-pushdown cable-curl',
    'v-squat barbell-hip-thrust plate-loaded-leg-press seated-leg-curl standing-abductor-machine standing-dumbbell-calf-raise',
    'incline-dumbbell-press lat-pulldown machine-chest-press seated-cable-row cable-rear-delt-fly overhead-cable-triceps-extension cable-curl machine-crunch',
    'barbell-hip-thrust dumbbell-romanian-deadlift cable-kickback plate-loaded-chest-press lat-pulldown cable-lateral-raise machine-crunch',
  ])
})

test('city switches, missed dates and retries use a single completion sequence', () => {
  const sessions = []
  for (let idx=0; idx<4; idx++) {
    for (const city of ['beirut','current']) {
      assert.equal(nextProgramWorkoutIdx(rotationProgram(city),sessions,city),idx)
    }
    const draft = draftFor(idx%2 ? 'beirut' : 'current',idx,'2026-12-'+(10+idx))
    assert.equal(sessionSnapshot(draft),null)
    const session = sessionSnapshot(record(draft))
    sessions.unshift(session)
    assert.equal(nextRotationDay([...sessions, session]),(idx+1)%4)
  }
  assert.equal(nextRotationDay([...sessions,{date:'2026-12-01', name:'Lower'}]),0)
  assert.equal(nextRotationDay([{date:'2026-12-01', name:'Upper B'}]),3)
  assert.equal(gymLabel(undefined),'Unknown location')
})

test('only a Doha leg press log selects leg press. Alternatives are independent and per-side sets count once', () => {
  const old = {date:'2026-10-10',weights:{'Leg Press':100}}
  const lower = sessions=>rotationProgram('current',sessions)[1].exercises[2]
  assert.equal(lower([old,{...old,programId:'beirut'}]).exerciseId,'dumbbell-split-squat')
  assert.equal(lower([{...old,programId:'current'}]).exerciseId,'leg-press')
  const hip = beirut[1].exercises[1]
  assert.ok(canConfirmMachine('beirut',hip))
  assert.ok(!hip.alternatives.includes('Machine Hip Thrust'))
  assert.notEqual(hip.exerciseId,withSubstitution(hip,'Machine Hip Thrust').exerciseId)
  for (const [idx, slot, name] of [[1,4,'Side-Lying Leg Raise'],[3,2,'Quadruped Kickback']]) {
    const draft = selectExercise(draftFor('beirut',idx),slot)
    const move = draft.exercises[slot]
    assert.ok(move.alternatives.includes(name))
    draft.exercises[slot] = withSubstitution(move,name)
    assert.ok(draft.exercises[slot].perLeg)
    const session = sessionSnapshot(record(draft,0))
    assert.equal(session.sets[0].exerciseId,draft.exercises[slot].exerciseId)
    assert.equal(matchingHistory([session],'beirut',move).length,0)
    assert.deepEqual(volume([session,session]),[['Legs',1]])
  }
})

test('matching history and best sets are scoped to actual exercise, gym and setup', () => {
  const shared = city=>selectExercise(draftFor(city,0),1)
  const a = sessionSnapshot(record(shared('current'),18))
  const b = sessionSnapshot(record(shared('beirut'),30))
  const legacy = {...b,programId:undefined}
  const unrelated = sessionSnapshot(record(draftFor('current',0),100))
  const sessions = [a,b,legacy,unrelated]
  const original = structuredClone(sessions)
  for (const [city,kg] of [['current',18],['beirut',30]]) {
    const results = matchingHistory(sessions,city,doha[0].exercises[1])
    assert.equal(results.length,1)
    assert.equal(bestSet(results[0].sets).kg,kg)
  }
  assert.equal(workingSets([a,b,a,{...b,sets:b.sets.map(s=>({...s,id:'warm',warmup:true}))}]).length,2)
  assert.deepEqual(sessions,original)
})

test('offline reload, merged remote history and a lost sync acknowledgement preserve the draft and one completion', t => {
  const storage = new Map()
  globalThis.window = new EventTarget()
  globalThis.localStorage = {
    getItem:key=>storage.get(key) ?? null, setItem:(key,value)=>storage.set(key,value),
    removeItem:key=>storage.delete(key),
  }
  t.after(()=>{
    clearCloudSyncSink()
    resetSaveState()
    delete globalThis.window
    delete globalThis.localStorage
  })
  const load = key=>JSON.parse(storage.get(key))
  const active = 'afd-live-workout'
  const key = 'afd-sessions'
  const legacy = {date:'2024-01-01',name:'Chest',weights:{Press:45}}
  storage.set('afd-cloud-user-id','fixture')
  storage.set(key,JSON.stringify([legacy]))
  const draft = record(record(draftFor('beirut',1),40),42)
  assert.ok(persistRecord(active,draft))
  assert.ok(persistRecord('afd-workout-city','current'))
  assert.ok(!CLOUD_STATE_KEYS.includes('afd-workout-city'))
  clearCloudSyncSink()
  const resumed = load(active)
  assert.ok(validDraft(resumed))
  assert.deepEqual(resumed.sets,draft.sets)
  assert.equal(resumed.programId,'beirut')
  const session = sessionSnapshot(resumed)
  assert.ok(persistRecord(key,[legacy,session]))
  assert.ok(persistRecord(active,null))
  const remote = [legacy,{date:'2026-11-01',name:'Upper A',id:'prior'}]
  reconcileRemote(key,remote)
  const uploaded = load(key)
  assert.ok(validDataset(key,uploaded))
  assert.equal(uploaded.length,3)
  assert.deepEqual(uploaded.find(s=>s.date===legacy.date),legacy)
  assert.equal(mergeRecords(key,remote,uploaded,uploaded).local.length,3)
  reconcileRemote(key,uploaded)
  assert.equal(isCloudStateDirty(key),false)
  assert.equal(workingSets(load(key)).length,2)
  assert.equal(nextRotationDay(load(key)),2)
})
