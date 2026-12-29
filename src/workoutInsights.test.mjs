import test from 'node:test'
import assert from 'node:assert/strict'
import { personalRecords, previousSetLabel } from './workoutSession.js'
import { lastTrained } from './workoutVolume.js'
import { weeklyTrainingGoal } from './homeInsights.js'
import { hypertrophy } from './hypertrophy.js'

const move = hypertrophy('current')[2].exercises[0]
const session = (date,kg,reps) => ({
  date,programId:'current',exercises:[move],
  sets:[{...move,exercise:move.name,id:'1',range:'8-12',kg,reps,completedAt:123}],
})
const older = session('2026-12-13',20,9)
const recent = session('2026-12-14',20,10)
const today = '2026-12-17'

test('records compare load then reps against the best comparable set', () => {
  const history = [older, recent]
  assert.equal(personalRecords(older,history).length,0)
  assert.equal(personalRecords(recent,history)[0].previous.reps,9)
  assert.equal(personalRecords(session(today,20,10),history).length,0)
  assert.equal(personalRecords(session(today,22,8),history)[0].previous.reps,10)
  assert.equal(personalRecords({...recent,programId:'beirut'},history).length,0)
  for (const change of [{station:'B'},{range:'6-8'},{warmup:true},{convention:'Total'}]) {
    const other = {...older,sets:[{...older.sets[0],...change}]}
    assert.equal(personalRecords(recent,[other]).length,0)
  }
})

test('past set labels preserve load changes and bodyweight', () => {
  assert.equal(previousSetLabel([...recent.sets,...older.sets,{kg:18,reps:12}]),'20 kg × 10, 9 · 18 kg × 12')
  assert.equal(previousSetLabel([{kg:0,reps:9,convention:'Bodyweight'}]),'Bodyweight × 9')
})

test('weekly days include completion logs while muscle dates require direct working sets', () => {
  const logs = [recent,older,{date:today,completionOnly:true,sets:[]},recent,
    session('2026-12-18',22,10),{date:'2026-12-16',sets:[{...recent.sets[0],warmup:true}]}]
  const muscles = lastTrained(logs,today)
  assert.deepEqual(muscles.filter(m=>m.date),[{name:'Total chest',date:recent.date}])
  assert.equal(weeklyTrainingGoal(logs.slice(0,5),4,new Date(today+'T12:00:00')).current,2)
})
