import LiftChart from './LiftChart'
import { useLayoutEffect, useRef, useState } from 'react'
import { ChartNoAxesColumn, ChevronRight, PersonStanding, ListEnd } from 'lucide-react'
import { bestSet, forMove, matchingHistory, prescription } from './workoutSession'
import WorkoutTechnique from './WorkoutTechnique'
import './mobile/companion.css'

const labels = ['Performance', 'Technique', 'Up next']
const icons = [ChartNoAxesColumn, PersonStanding, ListEnd]
const formatSet = set => (set.kg ? set.kg + ' kg' : 'BW') + ' × ' + set.reps
const total = (sets, value) => sets.reduce((sum, set) => sum + value(set), 0)
const volume = sets => +total(sets, set => set.kg * set.reps).toFixed(2)
const dateLabel = date => new Date(date + 'T12:00:00').toLocaleDateString('en-US', { month:'short', day:'numeric' })

function Performance({ history, records, reuse, setup, move, compact }) {
  const [picked, pick] = useState(0)
  const previous = history[picked] ?? history[0]
  const reps = total(records, set => set.reps)
  if (!previous) return <div className="lift-empty">
    <strong>{records.length ? reps + ' reps · ' + volume(records) + ' kg volume' : 'First session at this setup'}</strong>
    <p>{move.station || move.exerciseId ? 'Your logged sets here will be the baseline for next time.' : 'Name this station to compare future sessions.'}</p>
    {!move.station && !records.length && <button onClick={setup}>Set station <ChevronRight size={15}/></button>}
  </div>

  const best = bestSet(history.flatMap(day => day.sets))
  const last = previous.sets[records.length] ?? previous.sets.at(-1)
  const matched = previous.sets.slice(0, records.length)
  const change = volume(records.slice(0, matched.length)) - volume(matched)
  return <div className="lift-performance">
    <LiftChart history={history} picked={picked} onPick={pick} compact={compact}/>
    <div>
      {compact && <small>{dateLabel(previous.date)} · {formatSet(bestSet(previous.sets))}</small>}
      <strong>{previous.sets.map(set => set.reps).join(' / ')} reps</strong>
      {records.length > 0 && <p>{reps} reps now{best.kg > 0 && ' · ' + (change > 0 ? '+' : '') + Number(change.toFixed(1)) + ' kg over ' + matched.length + (matched.length === 1 ? ' set' : ' sets')}</p>}
      {reuse && <button onClick={() => reuse(last)}>Use {formatSet(last)}</button>}
    </div>
  </div>
}

function Upcoming({ draft, sessions, select }) {
  const upcoming = draft.exercises.map((move, index) => ({ move, index, logged: forMove(draft, move).length }))
    .filter(item => item.index !== draft.cursor && item.logged < prescription(item.move).count)
  if (!upcoming.length) return <div className="lift-empty"><strong>Last exercise</strong><p>All other exercises are complete.</p></div>
  return <div className="lift-upcoming">{upcoming.map(({move, index, logged}) => {
    const previous = matchingHistory(sessions, draft.programId, move).find(day => day.date < draft.date)
    const last = previous?.sets[logged] ?? previous?.sets.at(-1)
    return <button key={index} onClick={() => select(index)}>
      <span>{index + 1}</span>
      <div><strong>{move.name}</strong><small>{move.sets}{logged > 0 && ' · ' + logged + ' done'}{last && ' · Last ' + formatSet(last)}</small></div>
      <ChevronRight size={18}/>
    </button>
  })}</div>
}

export default function WorkoutCompanion({ draft, history, sessions, records, reuse, select, setup, openDetails, page }) {
  const move = draft.exercises[draft.cursor]
  const initial = page ?? (draft.restUntil ? 2 : history.length || records.length ? 0 : 1)
  const [active, setActive] = useState(initial)
  const rail = useRef(null)
  const position = useRef(initial)
  useLayoutEffect(() => {
    const node = rail.current
    const align = () => { node.scrollLeft = position.current * node.clientWidth }
    align()
    const observer = new ResizeObserver(align)
    observer.observe(node)
    return () => observer.disconnect()
  }, [])
  function onScroll() {
    const node = rail.current
    if (!node.clientWidth) return
    const index = Math.round(node.scrollLeft / node.clientWidth)
    if (!labels[index]) return
    position.current = index
    setActive(index)
  }
  return <>
    {openDetails && <div className="lift-links">{icons.map((Icon, i) =>
      <button key={labels[i]} aria-haspopup="dialog" onClick={() => openDetails(i)}>
        <Icon size={16} aria-hidden="true"/>{labels[i]}
      </button>)}</div>}
    <div className="lift-companion" data-no-carousel-swipe="true">
    <div className="lift-tabs">{labels.map((label, i) =>
      <button key={label} aria-pressed={active === i} onClick={() => {
        const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
        rail.current.scrollTo({ left: i * rail.current.clientWidth, behavior: reduced ? 'instant' : 'smooth' })
      }}>{label}</button>)}</div>
    <div className="lift-rail" ref={rail} onScroll={onScroll}>
      <section inert={active !== 0}><Performance compact={!!openDetails} {...{history, records, move, reuse, setup}}/></section>
      <section inert={active !== 1}><WorkoutTechnique {...{move, setup}}/></section>
      <section inert={active !== 2}><Upcoming {...{draft, sessions, select}}/></section>
    </div>
    </div>
  </>
}
