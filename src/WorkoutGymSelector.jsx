import { gymLabel } from './workoutRotation'
import { WORKOUT_GYMS } from './workoutPrograms'

export default function WorkoutGymSelector({ value, onChange, loggedProgramId }) {
  return (
    <div className="ft-cities">
      <div role="group" aria-label="Workout gym" className="flex gap-1 p-1 rounded-xl chip">
        {WORKOUT_GYMS.map(gym => (
          <button aria-label={gym.label} title={gym.venue} key={gym.id} type="button" aria-pressed={value === gym.id} onClick={() => onChange(gym.id)}
            className={`press flex-1 rounded-lg px-3 py-2 text-[12px] font-semibold ${value === gym.id ? 'acc-chip' : 't3'}`}>
            {gym.flag} {gym.label}
          </button>
        ))}
      </div>
      {loggedProgramId && loggedProgramId !== value && <p className="text-[11px] mt-2 t3" role="status">
        {`Showing the logged ${gymLabel(loggedProgramId)} workout. Your gym choice applies to the next unlogged day.`}
      </p>}
    </div>
  )
}
