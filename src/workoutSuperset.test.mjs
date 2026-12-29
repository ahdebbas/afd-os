import test from 'node:test'
import assert from 'node:assert/strict'
import { createDraft, logSet, pairExercises, quickExercise, selectExercise, sessionSnapshot, supersetPartner, validDraft } from './workoutSession.js'

const date = '2026-12-26'
const now = Date.parse(date+'T10:00Z')
const plan = {
  name:'Full Body',
  exercises:[
    { name:'Bench Press', sets:'4×5', rest:90 },
    { name:'Barbell Row', sets:'3×8', rest:120 },
    { name:'Back Squat', sets:'3×6' },
  ],
}
const start = () => createDraft({plan, idx:0, programId:'current', date, now})
const log = draft => logSet({...draft, restUntil:null}, {kg:50, reps:6, now})

test('a superset advances in rounds, survives reload and uses the second lift’s rest', () => {
  let session = pairExercises(start(),1)
  for (let round=0; round<3; round++) {
    session = JSON.parse(JSON.stringify(log(session)))
    assert.ok(validDraft(session))
    assert.equal(session.cursor,1)
    assert.equal(session.restUntil,null)
    session = log(session)
    assert.equal(session.cursor,0)
    assert.equal(session.restUntil,now+120000)
  }
  assert.equal(supersetPartner(session),-1)
  assert.equal(quickExercise(session),2)
  session = log(session)
  assert.equal(session.cursor,2)
  assert.equal(session.restUntil,now+90000)
  assert.deepEqual(sessionSnapshot(session).sets.map(s=>s.exercise),[
    'Bench Press','Barbell Row','Bench Press','Barbell Row','Bench Press','Barbell Row','Bench Press',
  ])
})

test('starting mid-workout and leaving the pair preserves both inputs and the pending round', () => {
  let session = pairExercises(selectExercise(log(log(start())),1),0)
  session = log(session)
  assert.equal(session.cursor,0)
  assert.equal(session.restUntil,null)
  const away = selectExercise({...session,input:{kg:'42.5'}},2)
  assert.equal(quickExercise(away),0)
  assert.equal(supersetPartner(away),-1)
  session = selectExercise({...away,input:{kg:'70'}},0)
  assert.equal(session.input.kg,'42.5')
  assert.equal(quickExercise(session),1)
  session = log(session)
  assert.equal(session.cursor,1)
  assert.equal(session.restUntil,now+90000)
  assert.equal(selectExercise(session,2).input.kg,'70')
})

test('warmups, corrections and drops do not advance a pair, unpair restores regular rest', () => {
  let draft = pairExercises(start(),1)
  for (const type of ['warmup','drop']) {
    draft = log({...draft,input:{type}})
    assert.equal(draft.cursor,0)
    assert.equal(draft.sets.length,0)
  }
  draft = selectExercise(log(draft),0)
  const edit = logSet({...draft,editing:draft.sets[0].id},{kg:60,reps:8,now})
  assert.equal(edit.sets.length,1)
  assert.equal(edit.cursor,0)
  assert.equal(edit.roundStartedBy,0)
  const unpaired = log(pairExercises(edit,null))
  assert.equal(unpaired.cursor,0)
  assert.equal(unpaired.restUntil,now+90000)
})

test('pairing respects disabled rest and rejects completed, missing or identical partners', () => {
  const draft = {...start(),autoRest:false}
  for (const partner of [0,3,-1]) assert.equal(pairExercises(draft,partner),draft)
  const next = log(log(pairExercises(draft,1)))
  assert.equal(next.restUntil,null)
  const complete = log(log(pairExercises(selectExercise(next,1),null)))
  assert.equal(pairExercises(complete,1),complete)
})
