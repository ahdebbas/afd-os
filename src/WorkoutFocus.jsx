import { useState } from 'react'
import { Check, Timer } from 'lucide-react'
import { useOs } from './os'
import { lastRecordedWeight } from './workoutHistory'

export default function WorkoutFocus({ name, date, exercises, completed, logged, sessions, onComplete, onLog }) {
  const { startTimer, timer } = useOs()
  const [lastChecked, setLastChecked] = useState(null)
  const next = logged ? null : exercises.find(exercise => !completed.includes(exercise.name))
  const count = exercises.filter(exercise => completed.includes(exercise.name)).length
  const last = next && lastRecordedWeight(sessions, next.name, date)
  const record = `${date}:${name}`
  const advanced = lastChecked?.record === record && lastChecked.next === next?.name && completed.includes(lastChecked.exercise)
  const ready = !next && exercises.length > 0

  return <section className="workout-focus" aria-label="Workout progress">
    <div className="workout-focus-head">
      <h2>{name}</h2>
      {logged && <span className="workout-focus-logged"><Check size={16} aria-hidden="true" /> Logged</span>}
    </div>
    {!logged && exercises.length > 0 && <>
      <div className="workout-focus-progress" role="progressbar" aria-label="Exercises complete"
        aria-valuemin={0} aria-valuemax={exercises.length} aria-valuenow={count}
        style={{ '--exercise-count': exercises.length }}>
        {exercises.map(exercise => <i key={exercise.name}
          data-state={completed.includes(exercise.name) ? 'done' : exercise === next ? 'next' : 'queued'} />)}
      </div>
      <div className="workout-focus-count">{count} of {exercises.length} exercises complete</div>
    </>}
    {!logged && <div className="workout-focus-body">
      <div className="workout-focus-current" aria-live="polite">
        <div key={next?.name ?? 'ready'} className={advanced ? 'workout-focus-advance' : undefined}>
          {next && <span className="workout-focus-label">Next exercise</span>}
          <strong>{next?.name ?? (ready ? 'Ready to log' : 'No exercises in this workout')}</strong>
          {next && <p>{next.sets}{next.perLeg ? ' per leg' : ''}<span>{last ? `Last time: ${last.weight} kg` : 'No previous weight'}</span></p>}
          {ready && <p>Log the session to count it toward your weekly target.</p>}
        </div>
      </div>
      {(next || ready) && <div className="workout-focus-actions">
        {next?.rest > 0 && <button type="button" className="workout-rest-button" disabled={!!timer} onClick={() => startTimer(next.rest)}>
          <Timer size={15} aria-hidden="true" /> {timer ? 'Rest running' : `${next.rest}s rest`}
        </button>}
        <button type="button" className="workout-complete-button" onClick={() => {
          if (!next) { onLog(); return }
          onComplete(next.name)
          setLastChecked({ record, exercise: next.name, next: exercises.find(exercise => exercise !== next && !completed.includes(exercise.name))?.name })
        }}><Check size={16} aria-hidden="true" /> {next ? 'Mark exercise complete' : 'Log workout'}</button>
      </div>}
    </div>}
  </section>
}
