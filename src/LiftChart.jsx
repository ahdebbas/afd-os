import { useLayoutEffect, useRef, useState } from 'react'
import { bestSet } from './workoutSession'

const dayLabel = date => new Date(date + 'T12:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric' })

// History is newest first. Render the most recent session at the right edge.
export default function LiftChart({ history, picked, onPick, compact = false }) {
  const [selection, setSelection] = useState(0)
  const rail = useRef(null)
  const sessions = compact ? history.slice(0, 6) : history
  const peaks = sessions.map(day => bestSet(day.sets))
  const weighted = history.some(day => day.sets.some(set => set.kg > 0))
  const value = set => weighted ? set.kg : set.reps
  const max = Math.max(1, ...peaks.map(value))
  const requested = picked ?? selection
  const index = sessions[requested] ? requested : 0
  const selected = peaks[index]
  useLayoutEffect(() => {
    const node = rail.current
    node.scrollLeft = node.scrollWidth
  }, [history.length])

  return <div className="lift-peaks" data-compact={compact || undefined}>
    <div className="peak-caption">
      <b>{weighted ? 'Max kg' : 'Max reps'}</b>
      <span>{compact ? value(selected) : dayLabel(sessions[index].date) + ' · ' +
        (weighted ? selected.kg + ' kg × ' : '') + selected.reps + ' reps'}</span>
    </div>
    <div className="peak-rail" ref={rail} data-no-carousel-swipe="true">
      {peaks.map((set, i) => {
        const day = sessions[i]
        const amount = value(set)
        return <button key={day.id ?? day.date + i} aria-pressed={i === index}
          aria-label={day.date + ', ' + set.kg + ' kg, ' + set.reps + ' reps'}
          onClick={() => (onPick ?? setSelection)(i)}>
          <span className="peak-column">
            {!compact && <b>{amount}</b>}
            <i style={{height:Math.max(2, amount / max * (compact ? 46 : 78))}}/>
          </span>
          {!compact && <small>{dayLabel(day.date)}</small>}
        </button>
      }).reverse()}
    </div>
  </div>
}
