import { useState } from 'react'
import { ArrowLeftRight } from 'lucide-react'
import { exerciseId, exerciseName, lastRecordedWeight } from './workoutHistory'

export default function WorkoutExerciseName({ exercise, sessions, date, catalog, onSwap, desktop = false }) {
  const [swapping, setSwapping] = useState(false)
  const last = lastRecordedWeight(sessions, exercise.name, date)
  const options = [...new Map([exercise, ...(exercise.alternatives || []).map(name => ({ name })), ...catalog]
    .map(item => [exerciseId(item.name), exerciseName(item.name)])).values()].sort()
  return (
    <span className="workout-exercise-copy block min-w-0">
      {swapping ? (
        <select autoFocus aria-label={`Swap ${exercise.name}`} value={exerciseName(exercise.name)}
          className={`workout-exercise-swap ${desktop ? 'd-input' : 'field rounded-lg'} w-full text-[12px]`}
          onBlur={() => setSwapping(false)} onChange={event => { onSwap(event.target.value); setSwapping(false) }}>
          {options.map(option => <option key={exerciseId(option)}>{option}</option>)}
        </select>
      ) : <button type="button" onClick={() => setSwapping(true)} aria-label={`Swap ${exercise.name}`}
        className="workout-exercise-swap text-left leading-snug"><span>{exercise.name}</span>{!desktop && <ArrowLeftRight size={14} aria-hidden="true" />}</button>}
      <span className={`workout-exercise-history block text-[10px] font-normal mt-0.5 ${desktop ? 'd-t3' : 't3'}`}>
        {last ? `Last ${last.weight} kg · ${last.date}` : 'No previous weight'}
      </span>
    </span>
  )
}
