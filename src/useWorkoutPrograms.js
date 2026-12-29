import { DEFAULT_WEIGHTS } from './data'
import { hypertrophy } from './hypertrophy'
import { usePersistentState } from './hooks'
import { LEGACY_BEIRUT_PROGRAM, LEGACY_QATAR_PROGRAM, WORKOUT_GYMS } from './workoutPrograms'

const validGym = value => WORKOUT_GYMS.some(gym => gym.id === value)
const validWeights = value => value && typeof value === 'object' && !Array.isArray(value)
const validTemplate = value => value === null || (Array.isArray(value) && value.length === 4 && value.every(day => Array.isArray(day?.exercises)))
const EMPTY_WEIGHTS = {}

export function useWorkoutPrograms(loggedProgramId) {
  const [oldGym] = usePersistentState('afd-active-workout-program', 'current', validGym)
  const [activeProgramId, setActiveProgramId] = usePersistentState('afd-workout-city', oldGym, validGym)
  const [current, setCurrent] = usePersistentState('afd-program-doha-v5', null, validTemplate)
  const [legacyCurrent] = usePersistentState('afd-program-v2', LEGACY_QATAR_PROGRAM, Array.isArray)
  const [legacyBeirut] = usePersistentState('afd-program-beirut-v1', LEGACY_BEIRUT_PROGRAM, Array.isArray)
  const [beirut, setBeirut] = usePersistentState('afd-program-beirut-v5', null, validTemplate)
  const [currentWeights, setCurrentWeights] = usePersistentState('afd-weights', DEFAULT_WEIGHTS, validWeights)
  const [beirutWeights, setBeirutWeights] = usePersistentState('afd-weights-beirut', EMPTY_WEIGHTS, validWeights)
  const programId = validGym(loggedProgramId) ? loggedProgramId : activeProgramId
  const isBeirut = programId === 'beirut'
  const defaults = hypertrophy(programId)
  const saved = isBeirut ? beirut : current
  const persist = isBeirut ? setBeirut : setCurrent
  const program = saved ?? defaults
  return {
    activeProgramId, setActiveProgramId, programId, program,
    legacyProgram: isBeirut ? legacyBeirut : legacyCurrent,
    exerciseCatalog: program.flatMap(day => day.exercises),
    setProgram: update => persist(prev => typeof update === 'function' ? update(prev ?? defaults) : update),
    weights: isBeirut ? beirutWeights : currentWeights,
    setWeights: isBeirut ? setBeirutWeights : setCurrentWeights,
  }
}
