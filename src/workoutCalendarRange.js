import { shiftDay } from './mobile/trends.js'

export function calendarRange(day, monthly) {
  const start = monthly ? day.slice(0,7)+'-01' : shiftDay(day,-((new Date(day+'T12:00:00').getDay()+6)%7))
  const offset = monthly ? (new Date(start+'T12:00:00').getDay()+6)%7 : 0
  const length = monthly ? new Date(Number(day.slice(0,4)),Number(day.slice(5,7)),0).getDate() : 7
  return {start, end:shiftDay(start,length-1), offset, length}
}

// Sessions are newest first. An empty period still needs a selectable date for backfilling.
export function adjacentWorkoutDate(range, monthly, direction, sessions, today) {
  const anchor = direction < 0 ? shiftDay(range.start,-1) : shiftDay(range.end,1)
  if (anchor > today) return null
  const {start,end} = calendarRange(anchor,monthly)
  const through = end > today ? today : end
  return sessions.find(s => s.date >= start && s.date <= through)?.date ?? through
}
