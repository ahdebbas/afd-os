import { workingSets } from './workoutSession.js'

const targets = [
  ['Total chest',16,/chest/i,true], ['Upper chest',11,/upper chest/i], ['Other chest',5,/^chest$/i],
  ['Direct shoulders',16,/lateral delts|rear delts/i,true], ['Lateral delts',10,/lateral delts/i], ['Rear delts',6,/rear delts/i],
  ['Glutes',17,/glute/i,true], ['Glute maximus',12,/glute maximus/i], ['Glute medius/minimus',5,/medius|minimus/i],
  ['Back',11,/back|lats/i], ['Quadriceps',8,/quadriceps/i], ['Hamstrings',5,/hamstrings/i],
  ['Biceps & elbow flexors',4,/biceps|brach/i], ['Triceps',4,/triceps/i], ['Abdominals',4,/abdominals/i], ['Calves',3,/calves/i],
]
export function distribution(sessions) {
  const sets = workingSets(sessions)
  return { total:sets.length, rows:targets.map(([name,target,pattern,priority])=>{
    const primary = s=>pattern.test(s.primary)
    return { name,target,priority, count:sets.filter(primary).length,
      secondary:sets.filter(s=>!primary(s) && pattern.test(s.secondary)).length,
      frequency:new Set(sessions.filter(h=>workingSets([h]).some(primary)).map(h=>h.date)).size }
  }) }
}

// Use direct work only. A completion-only log cannot establish muscle activity.
export function lastTrained(sessions, today) {
  const groups = targets.filter(([name,,,priority]) => priority || !/chest|delts|glute/i.test(name))
  const latest = new Map()
  for (const session of sessions) {
    if (session.date > today || session.completionOnly) continue
    for (const set of workingSets([session])) {
      for (const [name,,pattern] of groups) {
        if (pattern.test(set.primary) && (latest.get(name) ?? '') < session.date) latest.set(name,session.date)
      }
    }
  }
  return groups.map(([name]) => ({name, date:latest.get(name)}))
    .sort((a,b) => (b.date ?? '').localeCompare(a.date ?? ''))
}
