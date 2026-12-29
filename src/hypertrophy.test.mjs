import test from 'node:test'
import assert from 'node:assert/strict'
import { hypertrophy } from './hypertrophy.js'
import { distribution } from './workoutVolume.js'
import { createDraft, logSet, prescription, matchingHistory, progressEvidence, validDraft, sessionSnapshot } from './workoutSession.js'
import { nextRotationDay } from './workoutRotation.js'
import { validDataset } from './backup.js'
import { CLOUD_STATE_KEYS } from './cloudSync.js'

for (const programId of ['current','beirut']) test(programId+' complete rotation and offline draft',()=>{
  const program = hypertrophy(programId)
  const key = 'afd-program-'+(programId==='current'?'doha':'beirut')+'-v5'
  assert.ok(CLOUD_STATE_KEYS.includes(key) && validDataset(key,program))
  const logs = program.map((plan,idx)=>{
    let d = createDraft({programId,plan,idx,date:'2026-12-1'+idx})
    for(const e of plan.exercises){
      assert.ok(e.primary && e.secondary && e.slotId && e.familyId)
      for(const type of ['warmup','drop']) d = logSet({...d,input:{type}},{kg:10,reps:5})
      const target = prescription(e)
      for(let i=0;i<target.count;i++) d=logSet({...d,input:{rir:'2'}},{kg:20,reps:target.max})
      d=JSON.parse(JSON.stringify(d))
      assert.ok(validDraft(d))
    }
    return sessionSnapshot(d)
  })
  assert.deepEqual(logs.map(s=>s.sets.length),[20,19,22,21])
  assert.equal(nextRotationDay(logs),0)
  const {rows,total}=distribution(logs)
  assert.equal(total,82)
  for(const row of rows) assert.equal(row.count,row.target,row.name)
  const move = logs[0].exercises[0]
  const history = matchingHistory(logs,programId,move)
  assert.equal(history.length,1)
  assert.equal(matchingHistory(logs,programId==='current'?'beirut':'current',move).length,0)
  assert.equal(progressEvidence(history,move).ready,true)
  history[0].sets[0].rir=0
  assert.equal(progressEvidence(history,move).ready,false)
  history[0].sets[0].rir=null
  assert.equal(progressEvidence(history,move).optional,true)
})

test('load charts include older rep ranges without changing progression or mixing stations', () => {
  const plan = hypertrophy('current')[0]
  const draft = createDraft({ programId:'current', plan, idx:0, date:'2026-12-01' })
  const session = sessionSnapshot(logSet(draft, { kg:40, reps:8 }))
  const move = { ...draft.exercises[0], sets:'3×15–20' }
  const history = [session, { ...session, sets:session.sets.map(set => ({ ...set, station:'Other' })) }]
  assert.equal(matchingHistory(history,'current',move).length, 0)
  const chart = matchingHistory(history,'current',move,{ allRanges:true })
  assert.equal(chart.length, 1)
  assert.equal(chart[0].sets[0].kg, 40)
})
