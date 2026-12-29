import { usePersistentState } from './hooks'

const validRecords = value => value && typeof value === 'object' && !Array.isArray(value)
const EMPTY_RECORDS = {}

export const useWorkoutSwaps = () => usePersistentState('afd-workout-swaps', EMPTY_RECORDS, validRecords)
export const useWorkoutProgress = () => usePersistentState('afd-fit-exercise-progress', EMPTY_RECORDS, validRecords)
