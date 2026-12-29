import test from 'node:test'
import assert from 'node:assert/strict'
import { calendarRange, adjacentWorkoutDate } from './workoutCalendarRange.js'

test('workout weeks run Monday through Sunday including across years', () => {
  const expected = {start:'2026-12-28',end:'2027-01-03',offset:0,length:7}
  assert.deepEqual(calendarRange('2027-01-03',false),expected)
  assert.deepEqual(calendarRange('2026-12-28',false),expected)
  assert.equal(calendarRange('2026-03-29',false).start,'2026-03-23')
})

test('month grids align to Monday in leap years and six-row months', () => {
  assert.deepEqual(calendarRange('2024-02-29',true),{start:'2024-02-01',end:'2024-02-29',offset:3,length:29})
  assert.deepEqual(calendarRange('2026-11-30',true),{start:'2026-11-01',end:'2026-11-30',offset:6,length:30})
})

test('paging chooses the newest workout in the adjacent period or a past empty date', () => {
  const sessions = ['2027-01-05','2026-12-29','2026-12-27','2026-12-22'].map(date=>({date}))
  const today='2027-01-06'
  const jan=calendarRange(today,true)
  assert.equal(adjacentWorkoutDate(jan,true,-1,sessions,today),'2026-12-29')
  assert.equal(adjacentWorkoutDate(jan,true,1,sessions,today),null)
  const week=calendarRange('2026-12-30',false)
  assert.equal(adjacentWorkoutDate(week,false,-1,sessions,today),'2026-12-27')
  assert.equal(adjacentWorkoutDate(week,false,1,[],today),today)
  assert.equal(adjacentWorkoutDate(calendarRange('2026-12-31',true),true,-1,[],today),'2026-11-30')
})
