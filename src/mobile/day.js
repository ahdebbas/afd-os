import { isDateKey } from '../dates.js'
import { shiftDay } from './trends.js'

export const MACROS = ['kcal', 'protein', 'carbs', 'fat']

export function nutritionTotals(items) {
  return Object.fromEntries(MACROS.map(k => [k, items.reduce((sum, item) => sum + Number(item[k] ?? 0), 0)]))
}

// A completed day refers to the exact observations reviewed. A later edit, even
// from an older client, reopens it. Undoing that edit restores its status.
export const signature = items => JSON.stringify(items.map(item => [
  item.uid, item.name, item.portion, ...MACROS.map(k => item[k]),
]))
export const isComplete = (items, record) => Boolean(items?.length && record?.signature === signature(items))

export function foodWeek(end, logs, coverage) {
  const days = Array.from({ length: 7 }, (_, i) => {
    const day = shiftDay(end, i - 6)
    const items = logs[day] || []
    return { day, ...nutritionTotals(items), count: items.length, complete: isComplete(items, coverage[day]),
      target: coverage[day]?.targets?.kcal }
  })
  const complete = days.filter(d => d.complete)
  const average = key => complete.length ? Math.round(complete.reduce((sum, d) => sum + d[key], 0) / complete.length) : null
  return { days, complete, average, met: complete.filter(d => d.kcal <= d.target).length }
}

export function mealPicks(logs, presets, day, hour, hasPhoto = ()=>false) {
  const score = new Map()
  const options = new Map(presets.map(item => [item.name, item]))
  const start = shiftDay(day, -28)
  for (const date of Object.keys(logs).filter(d => isDateKey(d) && d >= start && d <= day).sort().reverse()) {
    for (const item of [...logs[date]].reverse()) {
      if (!item.name) continue
      if (!options.has(item.name)) options.set(item.name, item)
      const near = Number.isInteger(item.mealHour) && Math.abs(item.mealHour - hour) <= 2
      const recent = date >= shiftDay(day, -6)
      score.set(item.name, (score.get(item.name) || 0) + (near ? 3 : 1) * (recent ? 2 : 1))
    }
  }
  const defaultCategory = hour < 11 ? 'Breakfast' : 'Meals'
  return [...options.values()].sort((a, b) => (score.get(b.name) || 0) - (score.get(a.name) || 0)
    || Number(b.category === defaultCategory) - Number(a.category === defaultCategory)
    || Number(hasPhoto(b)) - Number(hasPhoto(a)))
}

export function homePriority({ draft, failed, urgent, hour, trained, closed, targetReached, hasFood }) {
  if (draft) return 'resume'
  if (failed) return 'sync'
  if (urgent) return 'cash'
  if (hour >= 18 && !closed) return 'evening'
  if (hour < 11 && !trained) return 'brief'
  if (!trained && !targetReached && hour < 18) return 'train'
  if (trained && !closed && !hasFood) return 'meal'
  return 'review'
}

// Never pool machines, loads on different stations, or dissimilar rep counts.
export function compareLifts(sessions, end) {
  const groups = new Map()
  const since = shiftDay(end, -29)
  for (const s of sessions) {
    if (!isDateKey(s.date) || s.date < since || s.date > end || !Array.isArray(s.sets)) continue
    for (const set of s.sets) {
      if (!set.exercise || (!set.station && !set.exerciseId) || !set.convention || !s.programId || !(set.kg > 0) ||
          !Number.isInteger(set.reps) || set.reps <= 0 || set.warmup || set.type === 'warmup') continue
      const key = JSON.stringify([s.programId, set.exerciseId ?? set.exercise, set.station, set.convention, set.reps])
      if (!groups.has(key)) groups.set(key, { ...set, programId: s.programId, days: new Map() })
      const group = groups.get(key)
      group.days.set(s.date, Math.max(group.days.get(s.date) || 0, set.kg))
    }
  }
  return [...groups.values()].filter(g => g.days.size > 1).map(g => {
    const dates = [...g.days.keys()].sort()
    return { ...g, dates, first: g.days.get(dates[0]), last: g.days.get(dates.at(-1)) }
  }).sort((a,b) => b.dates.length - a.dates.length || b.dates.at(-1).localeCompare(a.dates.at(-1)))
}

