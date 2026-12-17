import { usePersistentState } from './hooks'
import { exercisesForWorkout } from './workoutHistory'

const validRecords = value => value && typeof value === 'object' && !Array.isArray(value)
const EMPTY_RECORDS = {}

export const useWorkoutSwaps = () => usePersistentState('afd-workout-swaps', EMPTY_RECORDS, validRecords)
export const useWorkoutProgress = () => usePersistentState('afd-fit-exercise-progress', EMPTY_RECORDS, validRecords)

export function useWorkoutExercises({ date, programId, day, program, legacyProgram, session, setSessions }) {
  const [swaps, setSwaps] = useWorkoutSwaps()
  const key = `${date}:${programId}:${day}`
  const exercises = exercisesForWorkout({ date, programId, day, program, legacyProgram, session, swaps })
  const swapExercise = (index, name) => {
    if (session) {
      setSessions(previous => previous.map(item => item.date === date
        ? { ...item, exercises: exercises.map((exercise, i) => i === index ? { ...exercise, name } : exercise) } : item))
    } else {
      setSwaps(previous => ({ ...previous, [key]: { ...previous[key], [index]: name } }))
    }
  }
  return { exercises, swapExercise }
}
