import { dateKey } from './dates.js'
import { confirmedSets, setupKey, scanDelta } from './workoutSession.js'
import { gymLabel } from './workoutRotation.js'

const round1 = n => Number.isFinite(n) ? Math.round(n * 10) / 10 : null

// Deterministic — every number traces to a logged session or InBody reading. No estimation.
export function buildMonthlyWorkoutRecap({ sessions = [], inbody = [], weeklyTarget = 4, now = new Date() }) {
  const monthStart = dateKey(new Date(now.getFullYear(), now.getMonth(), 1))
  const monthLabel = new Date(`${monthStart}T00:00:00`).toLocaleDateString('en-US', { month: 'long', year: 'numeric' })
  const today = dateKey(now)
  const daysElapsed = now.getDate()

  const sessionsThisMonth = sessions.filter(s => s.date >= monthStart && s.date <= today)
  const sessionsBeforeMonth = sessions.filter(s => s.date < monthStart)

  const splitCounts = new Map()
  for (const s of sessionsThisMonth) splitCounts.set(s.name, (splitCounts.get(s.name) || 0) + 1)
  const splitBreakdown = [...splitCounts.entries()]
    .map(([name, count]) => ({ name, count }))
    .sort((a, b) => b.count - a.count)

  const expected = Math.max(0, Math.round((daysElapsed / 7) * weeklyTarget))
  const paceNote = sessionsThisMonth.length === 0
    ? 'No sessions logged yet this month.'
    : `${sessionsThisMonth.length} logged vs ~${expected} on a ${weeklyTarget}×/week pace.`

  const previous = new Map()
  const current = new Map()
  for (const session of [...sessionsBeforeMonth, ...sessionsThisMonth]) {
    if (!['current', 'beirut'].includes(session.programId)) continue
    const best = session.date < monthStart ? previous : current
    const lifts = Array.isArray(session.sets) ? confirmedSets(session) :
      Object.entries(session.weights ?? {}).map(([exercise, kg]) => ({ exercise, kg }))
    for (const lift of lifts) {
      const key = setupKey(session.programId, lift)
      if (Number.isFinite(lift.kg) && lift.kg > (best.get(key)?.weight ?? 0)) {
        best.set(key, { exercise:lift.exercise, gym:gymLabel(session.programId), weight:lift.kg })
      }
    }
  }
  const heaviestLift = [...current.values()].sort((a,b) => b.weight - a.weight)[0] ?? null
  const topGains = [...current].filter(([key, lift]) => lift.weight > previous.get(key)?.weight)
    .map(([key, lift]) => ({
      exercise:lift.exercise, gym:lift.gym, delta:round1(lift.weight - previous.get(key).weight),
    }))
    .sort((a, b) => b.delta - a.delta)
    .slice(0, 3)

  const orderedInbody = [...inbody].filter(r => r?.date).sort((a, b) => a.date.localeCompare(b.date))
  const latestThisMonth = [...orderedInbody].reverse().find(r => r.date >= monthStart && r.date <= today)
  const baseline = [...orderedInbody].reverse().find(r => r.date < monthStart)

  let bodyChange = null
  if (latestThisMonth && baseline) {
    bodyChange = {
      type: 'delta',
      fatPctDelta: scanDelta(baseline, latestThisMonth, 'fatPct'),
      weightDelta: scanDelta(baseline, latestThisMonth, 'weight'),
    }
  } else if (latestThisMonth) {
    const first = orderedInbody.find(r => r.date >= monthStart)
    bodyChange = { type: 'first', fatPct: first.fatPct, weight: first.weight }
  }

  return { monthLabel, sessionsCount: sessionsThisMonth.length, paceNote, splitBreakdown, topGains, heaviestLift, bodyChange }
}
