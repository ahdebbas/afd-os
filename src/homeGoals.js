import { FITNESS, TARGETS } from './data.js'

export const HOME_STATE_KEY = 'afd-home-v1'
export const HOME_GOALS = [
  { id: 'body', label: 'Body fat' },
  { id: 'training', label: 'Training' },
  { id: 'cash', label: 'Cash buffer' },
]
export const DEFAULT_HOME_STATE = {
  view: 'trajectory',
  mainGoal: 'body',
  goals: {
    fatPct: FITNESS.goal.fatPct,
    weeklyWorkouts: 4,
    protein: TARGETS.protein,
    cashBuffer: null,
  },
}

const optionalGrams = value => value == null || (Number.isInteger(value) && value >= 1 && value <= 1000)
const optionalNumber = value => String(value ?? '').trim() === '' ? null : Number(value)

export function validHomeGoals(goals) {
  return !!goals
    && Number.isFinite(goals.fatPct) && goals.fatPct >= 5 && goals.fatPct <= 40
    && Number.isInteger(goals.weeklyWorkouts) && goals.weeklyWorkouts >= 1 && goals.weeklyWorkouts <= 7
    && (goals.kcal == null || (Number.isInteger(goals.kcal) && goals.kcal >= 1 && goals.kcal <= 20000))
    && Number.isInteger(goals.protein) && goals.protein >= 1 && goals.protein <= 500
    && optionalGrams(goals.carbs) && optionalGrams(goals.fat)
    && (goals.cashBuffer === null || (Number.isInteger(goals.cashBuffer) && goals.cashBuffer >= 1 && goals.cashBuffer <= 10_000_000))
}

// Unset carbs and fat share the calories left after protein in the default 170 g / 54 g ratio.
export function nutritionTargets({ kcal, protein, carbs, fat } = {}) {
  const dailyKcal = kcal ?? TARGETS.kcal
  const dailyProtein = protein ?? TARGETS.protein
  const share = Math.max(0, dailyKcal - 4 * dailyProtein) / (TARGETS.kcal - 4 * TARGETS.protein)
  return {
    kcal: dailyKcal,
    protein: dailyProtein,
    carbs: carbs ?? Math.round(TARGETS.carbs * share),
    fat: fat ?? Math.round(TARGETS.fat * share),
  }
}

// A day uses the latest target edit made on or before it.
export function targetsOn(home, day) {
  const goals = home?.goals || {}
  const history = home?.goalHistory || {}
  const entry = history[Object.keys(history).filter(date => date <= day).sort().at(-1)]
  return nutritionTargets(entry
    ? { kcal: entry.kcal ?? goals.kcal, protein: entry.protein ?? goals.protein, carbs: entry.carbs, fat: entry.fat }
    : goals)
}

export function applyGoalEdit(previous, goals, day) {
  const next = { ...previous.goals, ...goals }
  return {
    ...previous,
    goals: next,
    goalHistory: {
      '0001-01-01': { kcal: TARGETS.kcal, protein: previous.goals.protein },
      ...previous.goalHistory,
      [day]: { kcal: next.kcal, protein: next.protein, carbs: next.carbs ?? null, fat: next.fat ?? null },
    },
  }
}

export const validHomeState = value => !!value
  && ['trajectory', 'classic'].includes(value.view)
  && HOME_GOALS.some(goal => goal.id === value.mainGoal)
  && validHomeGoals(value.goals)

export function parseHomeGoals(values) {
  const goals = {
    fatPct: Number(values.fatPct),
    weeklyWorkouts: Number(values.weeklyWorkouts),
    protein: Number(values.protein),
    ...(values.kcal != null ? { kcal:Number(values.kcal) } : {}),
    ...(values.carbs !== undefined ? { carbs: optionalNumber(values.carbs) } : {}),
    ...(values.fat !== undefined ? { fat: optionalNumber(values.fat) } : {}),
    cashBuffer: optionalNumber(values.cashBuffer),
  }
  if (!validHomeGoals(goals)) {
    return { error: 'Use body fat 5-40%, 1-7 whole workouts per week, 1-20,000 whole kcal, 1-500g whole protein, blank or 1-1,000g whole carbs and fat, and an optional whole USD buffer from 1 to 10,000,000.' }
  }
  return { goals }
}
